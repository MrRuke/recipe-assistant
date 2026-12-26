"""Which names mean the same food, and labels written into a name. No AI, no database."""

import re

_WORD = re.compile(r"\d+(?:[.,]\d+)?|[^\W\d_]+|%")
_CYRILLIC = re.compile(r"[а-я]")
# How a food is cut does not make it another food.
_CUTTING = re.compile(
    r"(?:на)?терт\w+|(?:на|по)?резан\w+|измельчен\w+|кубиками|ломтиками|соломкой|мелко|крупно"
    r"|grated|shredded|sliced|chopped|diced|cubed|finely|coarsely"
)
_LABEL = re.compile(
    r"(\d+(?:[.,]\d+)?)\s*(?:kcal|ккал)\s*(?:/|на|per|in|в|за|auf|pro|je)?\s*(\d+(?:[.,]\d+)?)\s*(?:г|гр|g)(?![^\W\d_])",
    re.IGNORECASE,
)
HIGHEST_KCAL = 900


def match_key(name: str) -> frozenset[str]:
    """Equal for "Cheese" and "grated cheese", but not for "parmesan cheese"."""
    text = re.sub(r"\([^)]*\)", " ", name.casefold().replace("ё", "е"))
    words = _WORD.findall(text)
    kept = [word for word in words if not _CUTTING.fullmatch(word)]
    return frozenset(_stem(word) for word in kept or words)


def _stem(word: str) -> str:
    if _CYRILLIC.search(word):
        # "сыра" and "сыр", "яйца" and "яйцо".
        return word[:-1] if len(word) > 3 and word[-1] in "аеиоуыьюя" else word
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def read_label(name: str) -> float | None:
    """Calories per 100 g from a name such as "cheese (132 kcal / 50 g)"."""
    match = _LABEL.search(name)
    if not match:
        return None
    kcal, grams = (float(number.replace(",", ".")) for number in match.groups())
    if not grams or kcal / grams * 100 > HIGHEST_KCAL:
        return None
    return round(kcal / grams * 100, 1)
