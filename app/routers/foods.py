from fastapi import APIRouter, HTTPException

from ..food_db import VALUES, save_food, search_usda, usda_food
from ..schemas import FoodInput

router = APIRouter(prefix="/api/foods", tags=["Foods"])


@router.get("/usda")
async def find_usda_foods(q: str):
    return {"foods": search_usda(q, limit=15)}


@router.put("")
async def correct_food(food: FoodInput):
    if food.usda_id is None:
        return save_food(food.name, food.model_dump(include=set(VALUES)), "own")
    entry = usda_food(food.usda_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="Food not found")
    return save_food(food.name, entry, "own", entry["name"])
