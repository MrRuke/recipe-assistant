"""Adding up amounts for the shopping list. No AI, no database."""

import re

from .nutrition import parse_grams

_NUMBER = r"(\d+/[1-9]\d*|\d+(?:[.,]\d+)?)"
_VOLUME = re.compile(
    rf"^\s*{_NUMBER}\s*(мл|ml|литр(?:а|ов)?|л|lit(?:er|re)s?|l)(?![^\W\d_])",
    re.IGNORECASE,
)
# "2", "3 tbsp", "1/2 ч.л.", and "2.6 cloves (13 g)" as adapting writes it.
_COUNTED = re.compile(rf"^\s*{_NUMBER}\s*([^\d\s(+,-][^\d(+]*?)?\s*(?:\([^)]*\))?\s*$")
# Russian words change with the number; these short forms do not.
_FIXED_RUSSIAN = {"шт", "стл", "чл", "уп", "пач"}
_CYRILLIC = re.compile(r"[а-яё]", re.IGNORECASE)
_TO_TASTE = re.compile(r"вкус|taste", re.IGNORECASE)


def add_up(amounts: list[str]) -> str:
    """One text for all amounts: "700 g", or "2 cloves + 10 g" when they do not add up."""
    written = [amount.strip() for amount in amounts if amount.strip()]
    exact = [amount for amount in written if not _TO_TASTE.search(amount)]
    if not exact:
        return written[0] if written else ""
    if len(exact) == 1:
        return exact[0]
    # Each part is a number with its unit, or a text that cannot be added to anything.
    parts: dict[object, tuple[float, str]] = {}
    for position, amount in enumerate(exact):
        read = _read(amount)
        if read is None:
            parts[position] = (0, amount)
            continue
        kind, number, unit = read
        total, first_unit = parts.get(kind, (0, unit))
        parts[kind] = (total + number, first_unit)
    return " + ".join(
        unit if isinstance(kind, int) else f"{round(number, 2):g} {unit}".strip()
        for kind, (number, unit) in parts.items()
    )


def _read(amount: str) -> tuple[str, float, str] | None:
    russian = bool(_CYRILLIC.search(amount))
    grams = parse_grams(amount)
    if grams is not None:
        return "weight", grams, "г" if russian else "g"
    volume = _VOLUME.match(amount)
    if volume:
        small = volume[2].lower() in ("мл", "ml")
        number = _to_number(volume[1]) * (1 if small else 1000)
        return "volume", number, "мл" if russian else "ml"
    counted = _COUNTED.match(amount)
    if not counted:
        return None
    unit = counted[2] or ""
    plain = re.sub(r"[.\s]", "", unit).lower()
    if _CYRILLIC.search(unit) and plain not in _FIXED_RUSSIAN:
        return None
    return f"unit {plain}", _to_number(counted[1]), unit


def _to_number(text: str) -> float:
    top, _, bottom = text.replace(",", ".").partition("/")
    return float(top) / float(bottom or 1)
