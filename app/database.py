import sqlite3

from .config import SQLITE_DB_PATH


def init_sqlite():
    # Slow routes run in threads. Without a statement cache, two threads never
    # share a running query and cannot read each other's rows.
    conn = sqlite3.connect(SQLITE_DB_PATH, check_same_thread=False, cached_statements=0)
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
    # What people ate: names and grams. Calories are worked out on every read.
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS diary_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            member_id INTEGER NOT NULL,
            day TEXT NOT NULL,
            meal TEXT NOT NULL,
            meal_json TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    # Logins of the family. Only hashes of passwords and session tokens are kept.
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name_key TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            password_hash TEXT NOT NULL
        )
    """)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            expires_at REAL NOT NULL
        )
    """)
    # One weight per person and day.
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS weights (
            member_id INTEGER NOT NULL,
            day TEXT NOT NULL,
            weight_kg REAL NOT NULL,
            PRIMARY KEY (member_id, day)
        )
    """)
    # One list for the family. Amounts stay as written and are added up on reading.
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS shopping_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name_key TEXT NOT NULL,
            name TEXT NOT NULL,
            amounts_json TEXT NOT NULL,
            ticked INTEGER NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    # Foods the household buys, with values per 100 g and the words that mean them.
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            kcal REAL NOT NULL,
            protein_g REAL NOT NULL,
            fat_g REAL NOT NULL,
            carbs_g REAL NOT NULL,
            macros_source TEXT,
            words_json TEXT NOT NULL,
            saved_at REAL NOT NULL
        )
    """)
    # The snack fridge. Values are per piece; macros are empty when unknown.
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS snacks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name_key TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            kcal REAL NOT NULL,
            protein_g REAL,
            fat_g REAL,
            carbs_g REAL,
            count INTEGER NOT NULL
        )
    """)
    # Meals always eaten the same way. Calories are worked out on every read.
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS usual_meals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title_key TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            meal_json TEXT NOT NULL
        )
    """)
    # When a food was corrected, to tell whether a product came later.
    if not any(
        r[1] == "corrected_at" for r in cursor.execute("PRAGMA table_info(foods)")
    ):
        cursor.execute(
            "ALTER TABLE foods ADD COLUMN corrected_at REAL NOT NULL DEFAULT 0"
        )
    # What the weight trend added to the formula, and since when the target holds.
    present = {row[1] for row in cursor.execute("PRAGMA table_info(household_members)")}
    for column in ("adjustment_kcal INTEGER NOT NULL DEFAULT 0", "kcal_since TEXT"):
        if column.split()[0] not in present:
            cursor.execute(f"ALTER TABLE household_members ADD COLUMN {column}")
    conn.commit()
    return conn


sqlite_conn = init_sqlite()
