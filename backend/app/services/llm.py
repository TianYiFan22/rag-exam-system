import json
import re
from typing import Any, List

import httpx

from ..config import settings


class LLMError(Exception):
    pass


def extract_json(text: str) -> Any:
    """从大模型输出中提取第一段 JSON，兼容 ```json 代码块与前后说明文字。"""
    if not text:
        raise LLMError("模型返回为空")
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    decoder = json.JSONDecoder()
    for i, ch in enumerate(cleaned):
        if ch in "[{":
            try:
                value, _ = decoder.raw_decode(cleaned[i:])
                return value
            except json.JSONDecodeError:
                continue
    raise LLMError("模型未返回合法的 JSON 内容")


class LLMService:
    def __init__(self) -> None:
        self.base_url = settings.llm_base_url
        self.api_key = settings.llm_api_key
        self.model = settings.llm_model
        self.timeout = settings.llm_timeout

    @property
    def enabled(self) -> bool:
        return bool(self.api_key)

    def chat(
        self,
        messages: List[dict],
        temperature: float = 0.4,
        max_tokens: int = 3000,
    ) -> str:
        if not self.enabled:
            raise LLMError("未配置大模型 API Key")
        url = (
            self.base_url
            if self.base_url.endswith("/chat/completions")
            else f"{self.base_url}/chat/completions"
        )
        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": False,
        }
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        try:
            response = httpx.post(url, json=payload, headers=headers, timeout=self.timeout)
        except httpx.HTTPError as exc:
            raise LLMError(f"调用大模型服务失败：{exc}") from exc
        if response.status_code >= 400:
            raise LLMError(f"大模型接口返回 {response.status_code}：{response.text[:300]}")
        try:
            data = response.json()
            content = data["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise LLMError("大模型响应格式异常") from exc
        if isinstance(content, list):
            content = "".join(part.get("text", "") for part in content if isinstance(part, dict))
        return content or ""


llm_service = LLMService()
