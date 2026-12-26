from fastapi import Depends, FastAPI

from .accounts import current_user
from .routers import (
    auth,
    diary,
    foods,
    household,
    products,
    recipes,
    shopping,
    snacks,
    usual_meals,
    weight,
)

app = FastAPI(title="PP Recipes AI API", version="1.0.0")

app.include_router(auth.router)
for router in (
    recipes.router,
    foods.router,
    household.router,
    diary.router,
    weight.router,
    shopping.router,
    products.router,
    snacks.router,
    usual_meals.router,
):
    app.include_router(router, dependencies=[Depends(current_user)])


@app.get("/")
async def root():
    return {"message": "API works"}
