import uuid
from decimal import Decimal
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ProductBase(BaseModel):
    name: str
    description: Optional[str] = None
    barcode: Optional[str] = Field(default=None, max_length=128)
    price: Decimal
    category: Optional[str] = None
    image_url: Optional[str] = None
    stock_quantity: int = 0
    is_active: bool = True

    @field_validator("barcode", mode="before")
    @classmethod
    def normalize_barcode(cls, value):
        return (value.strip() or None) if isinstance(value, str) else value


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    barcode: Optional[str] = Field(default=None, max_length=128)
    price: Optional[Decimal] = None
    category: Optional[str] = None
    image_url: Optional[str] = None
    stock_quantity: Optional[int] = None
    is_active: Optional[bool] = None

    @field_validator("barcode", mode="before")
    @classmethod
    def normalize_barcode(cls, value):
        return (value.strip() or None) if isinstance(value, str) else value


class ProductResponse(ProductBase):
    id: uuid.UUID
    studio_id: uuid.UUID
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
