from pydantic import BaseModel
from typing import Any


class CodeRequest(BaseModel):
    code: str
    input_array: list[int] = []
    algorithm: str = ""
    stdin: str = ""


class ReviewRequest(BaseModel):
    code: str
    trace: list[Any] = []
