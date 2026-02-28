# AlphaVoice

AlphaVoice is a full-stack app that:

- runs a LangGraph-based multi-source ticker pipeline (`backend/`)
- generates portfolio briefings + podcast script (`src/` reused by backend)
- renders results in a Vite React dashboard (`frontend/`)
- optionally renders episode audio with ElevenLabs

## Project Structure

- `backend/`: FastAPI API and pipeline orchestration
- `frontend/`: Vite + React app
- `src/`: scoring + agent modules reused from notebook code
- `alphavoice_finalproject.ipynb`: original notebook workflow

## Local Setup

### 1. Secrets

Create `secrets.json` at the repo root (it is git-ignored). Use exactly these key names — the backend reads them by name:

```json
{
  "openai_api_key": "YOUR_OPENAI_API_KEY",
  "elevenlabs": "YOUR_ELEVENLABS_API_KEY",
  "fmp_api_key": "YOUR_FMP_KEY",
  "polygon": "YOUR_POLYGON_KEY",
  "rapidapi_key": "YOUR_RAPIDAPI_KEY",
  "tavily": "YOUR_TAVILY_KEY"
}
```

Key sources:

| Key | Where to get it |
|-----|----------------|
| `openai_api_key` | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) |
| `elevenlabs` | [elevenlabs.io](https://elevenlabs.io) → Profile → API Key |
| `fmp_api_key` | [financialmodelingprep.com](https://financialmodelingprep.com/developer/docs/) |
| `polygon` | [polygon.io](https://polygon.io/) |
| `rapidapi_key` | [rapidapi.com](https://rapidapi.com/) |
| `tavily` | [tavily.com](https://tavily.com/) |

> `elevenlabs` is only required for audio rendering. The pipeline runs without it and still produces transcript + briefings.

### 2. Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

> **Do not use `--reload`** — it restarts the server on file changes and will cause a "Run not found" error mid-run.

Verify it's running:

```bash
curl http://127.0.0.1:8000/health
# → {"status":"ok"}
```

### 3. Frontend

```bash
cd frontend
cp .env.example .env   # sets VITE_API_BASE_URL=http://127.0.0.1:8000
npm install
npm run dev
```

Open `http://localhost:3000`.

## Generated Local Files (Ignored by Git)

These are expected to be missing on a fresh clone and are recreated locally:

- `backend/.venv/`: created by `python3 -m venv .venv`
- `frontend/node_modules/`: created by `npm install`
- `frontend/dist/`: created by `npm run build`
- `frontend/.vercel/`: created by `npx vercel`
- `backend/outputs/`: created automatically when the backend starts; contains per-run result JSON and rendered MP3s
- `segments/`: created when audio segment files are generated
- `alphavoice_episode.mp3`: created after audio rendering
- `alphavoice_script.json`: created when script is exported locally

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Health check |
| `POST` | `/runs` | Start a new run |
| `GET` | `/runs/{id}` | Poll status and progress |
| `GET` | `/runs/{id}/result` | Fetch final result (briefings + script) |
| `POST` | `/runs/{id}/render-audio` | Render episode MP3 via ElevenLabs |

## Deployment

- **Frontend:** Vercel — `frontend/vercel.json` handles SPA rewrites. Set `VITE_API_BASE_URL` to your deployed backend URL before building.
- **Backend:** Render — `render.yaml` is included. Set the six API keys as environment variables in the Render dashboard (do not commit `secrets.json`).
