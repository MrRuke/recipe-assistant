from typing import Annotated, List, Literal, Self

from pydantic import BaseModel, Field, StringConstraints, model_validator

Text = Annotated[str, StringConstraints(strip_whitespace=True)]
RequiredText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


Meal = Literal["breakfast", "lunch", "dinner", "snack"]


class GenerateRequest(BaseModel):
    query: RequiredText
    member_ids: list[int] = []
    meal: Meal = "dinner"


class RefineRequest(BaseModel):
    current_recipe: dict
    refinement: RequiredText
    # The request the recipe was written for; it may name calories.
    query: str = ""
    member_ids: list[int] = []
    meal: Meal = "dinner"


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
    notes: str = ""
