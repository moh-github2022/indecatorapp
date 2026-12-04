"""TradeScope (Python) — run with: python main.py"""

import uvicorn

from app.config import PORT
from app.main import app

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=PORT)
