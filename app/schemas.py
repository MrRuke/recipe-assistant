import base64
import binascii
from datetime import date
from typing import Annotated, List, Literal, Self

from pydantic import BaseModel, Field, StringConstraints, model_validator

from .food_names import HIGHEST_KCAL

Text = Annotated[str, StringConstraints(strip_whitespace=True)]
RequiredText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


Meal = Literal["breakfast", "lunch", "dinner", "snack"]


class WeightInput(BaseModel):
    weight_kg: float = Field(ge=30, le=300)


class TargetInput(BaseModel):
    kcal: int
    day: date


class LoginInput(BaseModel):
    name: str = Field(max_length=100)
    password: str = Field(max_length=1000)


class PasswordInput(BaseModel):
    current: str = Field(max_length=1000)
    new: str = Field(min_length=10, max_length=1000)


class GenerateRequest(BaseModel):
    query: RequiredText
    member_ids: list[int] = []
    meal: Meal = "dinner"
    # Fits the meal to what is left of this day; None for the usual portions.
    day: date | None = None


class RefineRequest(BaseModel):
    current_recipe: dict
    refinement: RequiredText
    # The request the recipe was written for; it may name calories.
    query: str = ""
    member_ids: list[int] = []
    meal: Meal = "dinner"
    day: date | None = None


class SaveRequest(BaseModel):
    original_query: str
    recipe_data: dict


class IngredientInput(BaseModel):
    name: RequiredText
    amount: Text = ""


class RecipeInput(BaseModel):
    """What the recipe form sends. The server decides everything else."""

    title: RequiredText
    servings: int | None = Field(None, ge=1)
    prep_time_minutes: int | None = Field(None, ge=1)
    ingredients: list[IngredientInput] = Field(min_length=1)
    steps: list[RequiredText] = []
    notes: Text = ""


class GramsInput(BaseModel):
    index: int = Field(ge=0)
    name: str
    grams: float = Field(ge=0, le=50_000)


class CookedWeightInput(BaseModel):
    grams: float = Field(gt=0, le=50_000)


class FoodInput(BaseModel):
    """A correction: either another USDA entry, or all four values per 100 g."""

    name: RequiredText
    usda_id: int | None = None
    kcal: float | None = Field(None, ge=0, le=900)
    protein_g: float | None = Field(None, ge=0, le=100)
    fat_g: float | None = Field(None, ge=0, le=100)
    carbs_g: float | None = Field(None, ge=0, le=100)

    @model_validator(mode="after")
    def check_complete(self) -> Self:
        values = (self.kcal, self.protein_g, self.fat_g, self.carbs_g)
        if self.usda_id is None and None in values:
            raise ValueError("Fill in all four values per 100 g")
        return self


class ProductInput(BaseModel):
    """Values from a label, for any weight."""

    name: RequiredText = Field(max_length=200)
    kcal: float = Field(ge=0)
    protein_g: float | None = Field(None, ge=0)
    fat_g: float | None = Field(None, ge=0)
    carbs_g: float | None = Field(None, ge=0)
    per_g: float = Field(100, gt=0, le=5000)
    words: list[RequiredText] = Field([], max_length=30)

    def per_100_g(self, value: str) -> float | None:
        number = getattr(self, value)
        return None if number is None else round(number / self.per_g * 100, 1)

    @model_validator(mode="after")
    def check_possible(self) -> Self:
        macros = [self.per_100_g(m) or 0 for m in ("protein_g", "fat_g", "carbs_g")]
        if self.per_100_g("kcal") > HIGHEST_KCAL or max(macros) > 100:  # type: ignore
            raise ValueError("No food has that much; check the numbers and the weight")
        return self


class SnackInput(BaseModel):
    """Values are for one piece. Missing macros are estimated."""

    name: RequiredText = Field(max_length=200)
    kcal: float = Field(ge=0, le=5000)
    protein_g: float | None = Field(None, ge=0, le=1000)
    fat_g: float | None = Field(None, ge=0, le=1000)
    carbs_g: float | None = Field(None, ge=0, le=1000)
    count: int = Field(1, ge=0, le=999)


class EatSnackInput(BaseModel):
    member_id: int
    day: date


class MemberInput(BaseModel):
    """A person: either their own daily number, or all body data."""

    name: RequiredText
    height_cm: int | None = Field(None, ge=120, le=230)
    weight_kg: float | None = Field(None, ge=30, le=300)
    age: int | None = Field(None, ge=18, le=110)
    sex: Literal["male", "female"] | None = None
    activity: (
        Literal["sedentary", "light", "moderate", "active", "very_active"] | None
    ) = None
    goal: Literal["lose", "maintain", "gain"] | None = None
    own_daily_kcal: int | None = Field(None, ge=1000, le=6000)

    @model_validator(mode="after")
    def check_complete(self) -> Self:
        if self.own_daily_kcal is not None:
            return self
        body = (self.height_cm, self.weight_kg, self.age)
        if None in (*body, self.sex, self.activity, self.goal):
            raise ValueError("Fill in all body data or your own daily number")
        bmi = self.weight_kg / (self.height_cm / 100) ** 2  # type: ignore
        if self.goal == "lose" and bmi < 18.5:
            raise ValueError("This weight is already low; losing more is not advised")
        return self


def jpeg_bytes(photo: str) -> bytes:
    """Decodes a JPEG photo sent as base64."""
    try:
        data = base64.b64decode(photo, validate=True)
    except binascii.Error:
        raise ValueError("The photo is damaged")
    if not data.startswith(b"\xff\xd8\xff"):
        raise ValueError("The photo must be a JPEG")
    return data


Photo = Annotated[str, StringConstraints(max_length=8_000_000)]


class LabelToRead(BaseModel):
    """One package, photographed from one or two sides."""

    photos: list[Photo] = Field(min_length=1, max_length=2)
    language: Literal["en", "ru"] = "en"

    @model_validator(mode="after")
    def check_photos(self) -> Self:
        self.photo_bytes()
        return self

    def photo_bytes(self) -> list[bytes]:
        return [jpeg_bytes(photo) for photo in self.photos]


class MealToRead(BaseModel):
    """A meal described in words, shown on a JPEG photo (base64), or both."""

    text: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] = ""
    photo: Photo | None = None
    language: Literal["en", "ru"] = "en"

    @model_validator(mode="after")
    def check_content(self) -> Self:
        photo = self.photo_bytes()
        if not self.text and not photo:
            raise ValueError("Describe the meal or add a photo")
        return self

    def photo_bytes(self) -> bytes | None:
        return jpeg_bytes(self.photo) if self.photo else None


class FoodValues(BaseModel):
    """Per 100 g."""

    kcal: float = Field(ge=0, le=HIGHEST_KCAL)
    protein_g: float = Field(ge=0, le=100)
    fat_g: float = Field(ge=0, le=100)
    carbs_g: float = Field(ge=0, le=100)


class EatenFoodInput(BaseModel):
    name: RequiredText
    grams: float = Field(gt=0, le=5000)
    grams_source: Literal["amount", "ai", "own"] = "own"
    # Set when the calories were written for this meal; they win over the food list.
    values: FoodValues | None = None


class DiaryMealInput(BaseModel):
    meal: Meal
    title: RequiredText
    items: list[EatenFoodInput] = Field(min_length=1)
    # Set when a portion of a saved recipe is eaten again.
    recipe_id: int | None = None


class UsualMealInput(BaseModel):
    title: RequiredText
    # Portions of a saved recipe, foods, or both.
    recipe_id: int | None = None
    count: float | None = Field(None, gt=0, le=100)
    items: list[EatenFoodInput] = Field(default=[], max_length=100)

    @model_validator(mode="after")
    def has_something(self) -> Self:
        if self.recipe_id is None and not self.items:
            raise ValueError("choose a recipe or add a food")
        if self.recipe_id is not None and self.count is None:
            raise ValueError("say how many portions")
        return self


class EatUsualMealInput(BaseModel):
    member_id: int
    day: date
    meal: Meal
    # Portions of the recipe, when the meal has one.
    count: float | None = Field(None, gt=0, le=100)
    # For each food in order; 0 leaves it out this time.
    grams: list[Annotated[float, Field(ge=0, le=5000)]]


class DiaryPortionInput(BaseModel):
    recipe_id: int
    member_ids: list[int] = Field(min_length=1)
    meal: Meal
    # Whether the portions were fitted to the day.
    fit: bool = False
    # How many of the recipe's portions this person ate; replaces the target.
    count: float | None = Field(None, gt=0, le=100)


class ParseRequest(BaseModel):
    text: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=10_000),
    ]


class RecipeSchema(BaseModel):
    title: str
    description: str
    macros: dict | None
    prep_time_minutes: int | None
    ingredients: List[dict]
    steps: List[str]
    substitutions: List[str]
    source: str | None = None
    servings: int | None = None
    # How many portions each person last ate, by person id.
    eaten_portions: dict[int, float] | None = None
    # The whole cooked dish: estimated by AI, or weighed by the household ("own").
    cooked_weight_g: int | None = None
    cooked_weight_source: str | None = None
    notes: str = ""


class ShoppingItemInput(BaseModel):
    name: RequiredText
    amount: str = Field("", max_length=200)


class ShoppingInput(BaseModel):
    items: list[ShoppingItemInput] = Field(min_length=1, max_length=200)


class TickInput(BaseModel):
    ticked: bool
