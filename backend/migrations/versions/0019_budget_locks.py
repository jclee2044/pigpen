"""Share allocation locks through the existing monthly category snapshot."""
from alembic import op
import sqlalchemy as sa

revision = '0019'
down_revision = '0018'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('category_months', sa.Column('budget_locks', sa.JSON, nullable=False, server_default='[]'))


def downgrade():
    raise RuntimeError('Restore a verified backup')
