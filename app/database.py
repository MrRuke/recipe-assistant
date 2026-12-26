import sqlite3

import chromadb

from .config import CHROMA_DB_PATH, SQLITE_DB_PATH


def init_sqlite():
    conn = sqlite3.connect(SQLITE_DB_PATH, check_same_thread=False)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS saved_recipes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            original_query TEXT,
            recipe_json TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    # Values per 100 g, one row per ingredient name (see food_db.py).
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS foods (
            name_key TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            kcal REAL NOT NULL,
            protein_g REAL NOT NULL,
            fat_g REAL NOT NULL,
            carbs_g REAL NOT NULL,
            source TEXT NOT NULL CHECK (source IN ('usda', 'ai', 'own')),
            usda_name TEXT
        )
    """)
    # Body data is empty when the person gives their own daily number.
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS household_members (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            height_cm INTEGER,
            weight_kg REAL,
            age INTEGER,
            sex TEXT,
            activity TEXT,
            goal TEXT,
            own_daily_kcal INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    return conn


sqlite_conn = init_sqlite()

chroma_client = chromadb.PersistentClient(path=CHROMA_DB_PATH)
knowledge_collection = chroma_client.get_or_create_collection(
    name="pp_recipes_knowledge"
)
