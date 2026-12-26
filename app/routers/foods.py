from fastapi import APIRouter, HTTPException

from ..food_db import (
    VALUES,
    find_product,
    load_foods,
    save_food,
    search_usda,
    usda_food,
)
from ..nutrition import food_key
from ..products import store_product
from ..schemas import FoodInput

router = APIRouter(prefix="/api/foods", tags=["Foods"])


@router.get("/usda")
async def find_usda_foods(q: str):
    return {"foods": search_usda(q, limit=15)}


@router.put("")
async def correct_food(food: FoodInput):
    if food.usda_id is None:
        values, usda_name = food.model_dump(include=set(VALUES)), None
    else:
        values = usda_food(food.usda_id)
        if values is None:
            raise HTTPException(status_code=404, detail="Food not found")
        usda_name = values["name"]
    # A product has one set of values, wherever they are corrected.
    if product := find_product(food.name):
        values = {**values, "macros_source": "own"}
        store_product(product["name"], values, product["words"], product["id"])
        return load_foods().get(food_key(food.name))
    return save_food(food.name, values, "own", usda_name)
