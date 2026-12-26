"""Application factory. Importing this module has no database side effects."""
from contextlib import asynccontextmanager
from threading import Event, Thread
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from .config import Settings
from .errors import DomainError
from .database import Database
from .api import router
from sqlalchemy.exc import OperationalError
from starlette.datastructures import Headers
from starlette.middleware.gzip import GZipMiddleware


class ShellAndSyncCompression(GZipMiddleware):
    async def __call__(self, scope, receive, send):
        path = scope.get('path', '')
        if path.startswith(('/assets/', '/api/v1/sync/')) and scope.get('method') == 'GET':
            headers = Headers(scope=scope)
            # Leave range requests and explicit quality preferences untouched.
            accepted = headers.get('accept-encoding', '')
            # Starlette also sets Vary on uncompressed representations.
            if 'range' not in headers and ('gzip' not in accepted or 'gzip' in map(str.strip, accepted.split(','))):
                return await super().__call__(scope, receive, send)
        return await self.app(scope, receive, send)


def create_app(settings: Settings | None = None):
    settings = settings or Settings.from_env()
    @asynccontextmanager
    async def lifespan(app):
        stop=Event()
        worker=None
        review_worker=None
        if settings.environment != 'test':
            from .dictation import warm_up
            warm_up()
            from .receipt_worker import loop
            worker=Thread(target=loop,args=(app.state.database,stop,app.state.receipt_wake),daemon=True)
            worker.start()
            from .monthly_reviews import loop as review_loop
            review_worker=Thread(target=review_loop,args=(app.state.database,stop),daemon=True)
            review_worker.start()
        yield
        stop.set()
        app.state.receipt_wake.set()
        if worker:
            import asyncio
            await asyncio.to_thread(worker.join,50)
        if review_worker:
            import asyncio
            await asyncio.to_thread(review_worker.join,65)
    app = FastAPI(title="PigPen API", version="1.0.0", lifespan=lifespan)
    app.add_middleware(ShellAndSyncCompression, minimum_size=1024, compresslevel=4)
    app.state.settings = settings
    app.state.database = Database(settings)

    @app.exception_handler(DomainError)
    async def domain_error(request, exc):
        return JSONResponse(exc.body(), status_code=exc.status, headers={'Cache-Control': 'no-store'})

    @app.exception_handler(OperationalError)
    async def storage_error(request, exc):
        return JSONResponse(DomainError('storage_unavailable', 'Storage unavailable; verify migrations and retry', 503).body(), status_code=503)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, exc):
        # Pydantic's default input field can contain financials or push secrets.
        details = [{"loc": e["loc"], "type": e["type"], "message": e["msg"]} for e in exc.errors()]
        return JSONResponse({"error": {"code": "validation", "message": "Invalid request", "details": details}},
                            status_code=422, headers={'Cache-Control': 'no-store'})

    @app.get("/api/v1/health")
    def health():
        ready = app.state.database.ready()
        return JSONResponse({"status": "ok" if ready else "not_ready"}, status_code=200 if ready else 503)

    app.state.receipt_wake = Event()
    app.include_router(router(app.state.database, app.state.receipt_wake))
    if settings.static_dir:
        from .static import AppFiles
        app.mount('/', AppFiles(directory=settings.static_dir, html=True))
    return app
