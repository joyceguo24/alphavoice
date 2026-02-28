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

## 1) Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

API health check:

```bash
curl http://127.0.0.1:8000/health
```

## 2) Frontend

```bash
cd frontend
npm install
VITE_API_BASE_URL=http://127.0.0.1:8000 npm run dev
```

Open `http://localhost:3000`.

## Required Local Secrets

Create `secrets.json` at repo root (ignored by git):

```json
{
  "openai": "YOUR_OPENAI_API_KEY",
  "elevenlabs": "YOUR_ELEVENLABS_API_KEY",
  "fmp_api_key": "YOUR_FMP_KEY",
  "polygon": "YOUR_POLYGON_KEY",
  "rapidapi_key": "YOUR_RAPIDAPI_KEY",
  "tavily": "YOUR_TAVILY_KEY"
}
```

The backend auto-loads these into environment variables at runtime.

## Generated Local Files (Ignored by Git)

These are expected to be missing on a fresh clone and are recreated locally:

- `backend/.venv/`: created by `python3 -m venv .venv`
- `frontend/node_modules/`: created by `npm install`
- `frontend/dist/`: created by `npm run build`
- `frontend/.vercel/`: created by `npx vercel`
- `backend/outputs/`: created automatically when backend starts
- `segments/`: created when audio segment files are generated
- `alphavoice_episode.mp3`: created after audio rendering
- `alphavoice_script.json`: created when script is exported locally

## API Endpoints

- `POST /runs`: start a run
- `GET /runs/{id}`: poll status/progress
- `GET /runs/{id}/result`: fetch final result
- `POST /runs/{id}/render-audio`: render episode MP3 (ElevenLabs)

## Deployment Notes

- Frontend deploy: Vercel (`frontend/vercel.json` included for SPA rewrites)
- Backend deploy: Render (`render.yaml` included)
- For deployed frontend, set `VITE_API_BASE_URL` to your deployed backend URL.
