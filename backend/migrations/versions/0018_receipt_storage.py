"""Keep upload identity separate from the checksum of a compact receipt."""
from alembic import op
import sqlalchemy as sa

revision = '0018'
down_revision = '0017'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('receipt_scans', sa.Column('source_key', sa.String, nullable=True))


def downgrade():
    raise RuntimeError('Restore a verified backup')
