"""CSV upload validation and CSV formula-injection neutralization utilities."""

from __future__ import annotations

import csv
import io
from typing import Tuple

import pandas as pd

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")
_BINARY_SIGNATURES = (b"PK\x03\x04", b"%PDF", b"\x89PNG", b"\xff\xd8\xff", b"\x00\x00")


def sanitize_csv_cell(value: object) -> object:
    """Neutralizes spreadsheet formula injection on exported CSV cells."""
    if not isinstance(value, str):
        return value
    if not value:
        return value
    stripped_leading = value.lstrip(" ")
    if value[0] in _FORMULA_PREFIXES or (stripped_leading and stripped_leading[0] in _FORMULA_PREFIXES):
        return f"'{value}"
    return value


def sanitize_dataframe_for_export(df: pd.DataFrame) -> pd.DataFrame:
    """Returns a copy of df with all string/object cells neutralized against formula injection."""
    safe_df = df.copy()
    for col in safe_df.columns:
        if safe_df[col].dtype == object or pd.api.types.is_string_dtype(safe_df[col]):
            safe_df[col] = safe_df[col].map(sanitize_csv_cell)
    return safe_df


def validate_uploaded_csv_bytes(
    raw_bytes: bytes,
    filename: str = "upload.csv",
    max_bytes: int = 10 * 1024 * 1024,
    max_rows: int = 500,
    max_cols: int = 64,
) -> Tuple[str, int]:
    """Validates CSV extension, size, non-binary magic bytes, UTF-8 encoding, and dimensions."""
    clean_name = (filename or "").strip().lower()
    if clean_name and not clean_name.endswith(".csv"):
        raise ValueError("Only .csv files are permitted for batch ingestion.")
    if not raw_bytes:
        raise ValueError("Uploaded CSV file is empty.")
    if len(raw_bytes) > max_bytes:
        raise ValueError("CSV file exceeds maximum 10 MB size limit.")
    for sig in _BINARY_SIGNATURES:
        if raw_bytes.startswith(sig):
            raise ValueError("Invalid file signature: binary payloads are not permitted.")
    if b"\x00" in raw_bytes[:4096]:
        raise ValueError("Invalid file encoding: null bytes detected in CSV upload.")

    try:
        decoded = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("CSV upload must be valid UTF-8 text.") from exc

    reader = csv.reader(io.StringIO(decoded))
    rows_count = 0
    for idx, row in enumerate(reader):
        if idx == 0:
            if len(row) == 0:
                raise ValueError("CSV header row is empty.")
            if len(row) > max_cols:
                raise ValueError(f"CSV exceeds maximum allowed {max_cols} columns.")
        else:
            rows_count += 1
            if rows_count > max_rows:
                raise ValueError(f"CSV exceeds maximum {max_rows} rows per upload.")

    return decoded, rows_count
