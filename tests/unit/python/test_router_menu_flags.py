"""idle_return_s validation in services/router.py (config is hand-edited)."""

import pytest

from router import _positive_seconds


@pytest.mark.parametrize("value,expected", [
    (600, 600), (90.7, 90), (None, None),
    (0, None), (-5, None), ("600", None), ("600s", None), (True, None),
])
def test_positive_seconds(value, expected):
    assert _positive_seconds(value) == expected
