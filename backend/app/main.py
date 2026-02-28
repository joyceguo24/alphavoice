from __future__ import annotations

import os
import uuid
from pathlib import Path

from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .models import RenderAudioResponse, RunCreatedResponse, RunRecord, RunRequest, RunResult, RunStatus
from .pipeline import render_audio_for_run, run_alphavoice_pipeline
from .store import InMemoryRunStore


def _load_result_from_disk(run_id: str) -> RunResult | None:
    """Fall back to a persisted result JSON if the run isn't in the in-memory store."""
    result_file = outputs_root / run_id / "result.json"
    if result_file.exists():
        try:
            return RunResult.model_validate_json(result_file.read_text())
        except Exception:
            return None
    return None

app = FastAPI(title="AlphaVoice API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_origin_regex=os.getenv("CORS_ORIGIN_REGEX", r"https://.*\.vercel\.app"),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

store = InMemoryRunStore()
outputs_root = Path(__file__).resolve().parents[1] / "outputs"
outputs_root.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=outputs_root), name="media")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/runs", response_model=RunCreatedResponse)
def create_run(payload: RunRequest, background_tasks: BackgroundTasks) -> RunCreatedResponse:
    if not payload.portfolio:
        raise HTTPException(status_code=400, detail="Portfolio cannot be empty.")

    run_id = str(uuid.uuid4())
    store.create(run_id=run_id, request=payload)
    background_tasks.add_task(_execute_run, run_id, payload)
    return RunCreatedResponse(run_id=run_id, status=RunStatus.QUEUED)


def _execute_run(run_id: str, payload: RunRequest) -> None:
    try:
        run_alphavoice_pipeline(run_id=run_id, request=payload, store=store)
    except Exception as exc:  # pragma: no cover
        store.fail(run_id, str(exc))


@app.get("/runs/{run_id}", response_model=RunRecord)
def get_run(run_id: str) -> RunRecord:
    record = store.get(run_id)
    if not record:
        raise HTTPException(status_code=404, detail="Run not found.")
    return record


@app.get("/runs/{run_id}/result", response_model=RunResult)
def get_run_result(run_id: str) -> RunResult:
    record = store.get(run_id)
    if record:
        if record.status != RunStatus.COMPLETED or record.result is None:
            raise HTTPException(status_code=409, detail=f"Run is {record.status}.")
        return record.result
    # In-memory record missing (e.g. server restarted) — try disk fallback.
    result = _load_result_from_disk(run_id)
    if result:
        return result
    raise HTTPException(status_code=404, detail="Run not found.")


@app.post("/runs/{run_id}/render-audio", response_model=RenderAudioResponse)
def render_run_audio(run_id: str) -> RenderAudioResponse:
    record = store.get(run_id)
    if not record:
        # Try to restore from disk so rendering can proceed after a server restart.
        disk_result = _load_result_from_disk(run_id)
        if not disk_result:
            raise HTTPException(status_code=404, detail="Run not found.")
        store.create_completed(run_id=run_id, result=disk_result)
        record = store.get(run_id)
    if record.status != RunStatus.COMPLETED or not record.result:
        raise HTTPException(status_code=409, detail="Run is not completed.")
    try:
        audio_path = render_audio_for_run(run_id, store)
    except Exception as exc:
        store.update_progress(run_id, step="audio_failed")
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return RenderAudioResponse(run_id=run_id, audio_path=audio_path)
