"""Remember fixed percentages separately from fixed dollar amounts."""
from alembic import op
import sqlalchemy as sa

revision = '0020'
down_revision = '0019'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('category_months', sa.Column('percentage_locks', sa.JSON, nullable=False, server_default='[]'))


def downgrade():
    raise RuntimeError('Restore a verified backup')
