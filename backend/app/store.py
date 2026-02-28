from __future__ import annotations

from datetime import datetime, timezone
from threading import Lock

from .models import RunProgress, RunRecord, RunRequest, RunResult, RunStatus


class InMemoryRunStore:
    def __init__(self) -> None:
        self._runs: dict[str, RunRecord] = {}
        self._lock = Lock()

    def create(self, run_id: str, request: RunRequest) -> RunRecord:
        now = datetime.now(timezone.utc)
        record = RunRecord(
            run_id=run_id,
            status=RunStatus.QUEUED,
            created_at=now,
            updated_at=now,
            request=request,
            progress=RunProgress(step="queued", completed_tickers=0, total_tickers=0),
        )
        with self._lock:
            self._runs[run_id] = record
        return record

    def get(self, run_id: str) -> RunRecord | None:
        with self._lock:
            return self._runs.get(run_id)

    def mark_running(self, run_id: str, total_tickers: int) -> None:
        with self._lock:
            record = self._runs[run_id]
            record.status = RunStatus.RUNNING
            record.updated_at = datetime.now(timezone.utc)
            record.progress = RunProgress(
                step="running_ticker_research",
                completed_tickers=0,
                total_tickers=total_tickers,
            )

    def update_progress(self, run_id: str, step: str, completed_tickers: int | None = None) -> None:
        with self._lock:
            record = self._runs[run_id]
            record.updated_at = datetime.now(timezone.utc)
            record.progress.step = step
            if completed_tickers is not None:
                record.progress.completed_tickers = completed_tickers

    def complete(self, run_id: str, result: RunResult) -> None:
        with self._lock:
            record = self._runs[run_id]
            record.status = RunStatus.COMPLETED
            record.result = result
            record.error = None
            record.updated_at = datetime.now(timezone.utc)
            record.progress.step = "completed"

    def set_audio_path(
        self,
        run_id: str,
        audio_path: str,
        segment_timestamps: dict | None = None,
    ) -> None:
        with self._lock:
            record = self._runs[run_id]
            if record.result is None:
                return
            record.result.audio_path = audio_path
            if segment_timestamps is not None:
                record.result.segment_timestamps = segment_timestamps
            record.updated_at = datetime.now(timezone.utc)
            record.progress.step = "audio_rendered"

    def create_completed(self, run_id: str, result: RunResult) -> None:
        """Restore a completed run (e.g. loaded from disk after a server restart)."""
        now = datetime.now(timezone.utc)
        record = RunRecord(
            run_id=run_id,
            status=RunStatus.COMPLETED,
            created_at=now,
            updated_at=now,
            request=RunRequest(portfolio={}),
            progress=RunProgress(step="completed"),
            result=result,
        )
        with self._lock:
            self._runs[run_id] = record

    def fail(self, run_id: str, error: str) -> None:
        with self._lock:
            record = self._runs[run_id]
            record.status = RunStatus.FAILED
            record.error = error
            record.updated_at = datetime.now(timezone.utc)
            record.progress.step = "failed"
