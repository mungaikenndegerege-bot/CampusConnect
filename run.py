import os
from dotenv import load_dotenv
load_dotenv()   # loads .env for local development (ignored on Render where env vars are set directly)

from app import create_app
app = create_app()

# Auto-apply any pending migrations on startup (belt-and-suspenders in case
# the build-step migration was skipped, e.g. first deploy or manual rollout).
with app.app_context():
    try:
        from flask_migrate import upgrade as _db_upgrade
        _db_upgrade()
    except Exception as _e:
        import logging
        logging.getLogger(__name__).warning('Migration on startup failed (non-fatal): %s', _e)

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)
