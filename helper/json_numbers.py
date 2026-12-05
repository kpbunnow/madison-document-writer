"""JSON numbers readable by both helper and browser; no file or request authority."""

import json
import math
from collections.abc import Callable
from typing import NoReturn


def finite_json(raw: str | bytes | bytearray, number_error: str) -> object:
    """Keep ordinary JSON types and BOM handling, refusing nonfinite tokens and numeric overflow."""

    def refuse(token: str) -> NoReturn:
        raise ValueError(number_error)

    def number(text: str, kind: Callable[[str], int | float] = float) -> int | float:
        value = kind(text)
        try:
            finite = math.isfinite(value)
        except OverflowError:
            finite = False
        if not finite:
            refuse(text)
        return value

    result: object = json.loads(raw, parse_constant=refuse, parse_float=number, parse_int=lambda text: number(text, int))
    return result


def finite_values(value: object) -> bool:
    """Whether every number in an already-parsed value is finite. Python's json writes NaN and Infinity as tokens that
    no browser can parse, so a response must never carry them."""
    if isinstance(value, float):
        return math.isfinite(value)
    if isinstance(value, dict):
        return all(finite_values(v) for v in value.values())
    if isinstance(value, list):
        return all(finite_values(v) for v in value)
    return True
