import os
from dotenv import load_dotenv
load_dotenv()   # loads .env for local development (ignored on Render where env vars are set directly)

from app import create_app
app = create_app()
if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
