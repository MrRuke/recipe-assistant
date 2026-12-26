from fastapi import APIRouter, HTTPException

from ..food_db import MACROS, find_product, load_products
from ..label_reader import read_label
from ..products import complete_values, remove_product, store_product
from ..schemas import LabelToRead, ProductInput

router = APIRouter(prefix="/api/products", tags=["Products"])


def check_known(product_id: int) -> None:
    if all(product["id"] != product_id for product in load_products()):
        raise HTTPException(status_code=404, detail="Product not found")


def save(form: ProductInput, product_id: int | None = None) -> dict:
    same = find_product(form.name)
    if same and same["id"] != product_id:
        raise HTTPException(status_code=409, detail="This product is already there")
    macros = {macro: form.per_100_g(macro) for macro in MACROS}
    values = complete_values(form.name, form.per_100_g("kcal"), macros)  # type: ignore
    return store_product(form.name, values, form.words, product_id)


@router.get("")
async def get_products():
    return {"products": load_products()}


# Plain functions: a new name may need Gemini to estimate protein, fat and carbs.
@router.post("")
def add_product(form: ProductInput):
    return save(form)


@router.post("/read-label")
def read_product_label(form: LabelToRead):
    """Turns photos of a package into values to check. Saves nothing."""
    try:
        return read_label(form.photo_bytes(), form.language)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Could not read the label: {e}")


@router.put("/{product_id}")
def change_product(product_id: int, form: ProductInput):
    check_known(product_id)
    return save(form, product_id)


@router.delete("/{product_id}")
async def delete_product(product_id: int):
    check_known(product_id)
    remove_product(product_id)
    return {"status": "success"}
