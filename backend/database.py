"""Environment-only PostgreSQL settings. Only readiness accepts local defaults."""
import os

import psycopg


def connection_params(*, readiness=False):
    params = {
        'host': os.getenv('DATABASE_HOST'),
        'port': os.getenv('DATABASE_PORT', '5432' if readiness else None),
        'dbname': os.getenv('DATABASE_NAME', 'openinterview' if readiness else None),
        'user': os.getenv('DATABASE_USER', 'openinterview' if readiness else None),
        'password': os.getenv('DATABASE_PASSWORD'),
    }
    if not all(params.values()):
        raise ValueError('Set all DATABASE_* fields')
    return params


def ping():
    with psycopg.connect(**connection_params(readiness=True), connect_timeout=3,
                         options='-c statement_timeout=3000') as connection:
        if connection.execute('SELECT 1').fetchone() != (1,):
            raise RuntimeError('Database check failed')
