from contextlib import asynccontextmanager
import psycopg
from psycopg.rows import dict_row
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field


def connect():
    return psycopg.connect(connect_timeout=3, row_factory=dict_row)


@asynccontextmanager
async def lifespan(app):
    with connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS products (
            id int PRIMARY KEY, name text NOT NULL, price int NOT NULL)""")
        db.execute("""INSERT INTO products VALUES
            (1,'Studio headphones',3499),(2,'Pocket speaker',1299),
            (3,'Wireless earbuds',1999) ON CONFLICT DO NOTHING""")
        db.execute("""CREATE TABLE IF NOT EXISTS orders (
            id serial PRIMARY KEY, total int NOT NULL,
            items jsonb NOT NULL, created_at timestamptz DEFAULT now())""")
    yield


app = FastAPI(lifespan=lifespan)


@app.get('/api/health')
def health():
    with connect() as db:
        db.execute('SELECT 1 FROM products LIMIT 1')
    return {'status': 'ok', 'database': 'connected'}


@app.get('/api/products')
def products():
    with connect() as db:
        return db.execute('SELECT * FROM products ORDER BY id').fetchall()


class Cart(BaseModel):
    items: list[int] = Field(min_length=1, max_length=20)


@app.post('/api/orders', status_code=201)
def order(cart: Cart):
    with connect() as db:
        prices = {p['id']: p['price'] for p in db.execute('SELECT * FROM products')}
        if any(i not in prices for i in cart.items):
            raise HTTPException(400, 'Unknown product')
        total = sum(prices[i] for i in cart.items)
        return db.execute(
            'INSERT INTO orders(total,items) VALUES (%s,to_jsonb(%s::int[])) RETURNING id,total',
            (total, cart.items)).fetchone()
