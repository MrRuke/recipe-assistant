import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")

SQLITE_DB_PATH = os.path.join(DATA_DIR, "pp_recipes.db")
USDA_FOODS_PATH = os.path.join(DATA_DIR, "usda_foods.csv")

LLM_MODEL = "gemini-2.5-flash"
