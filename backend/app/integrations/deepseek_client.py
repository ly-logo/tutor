import json
import logging
from typing import List, Dict, Any, AsyncGenerator

import httpx


API_KEY = "sk-f53dce35ee244e26a14a48fec362eaf7"
BASE_URL = "https://api.deepseek.com/v1"
MODEL = "deepseek-chat"

logger = logging.getLogger("deepseek_client")


class DeepSeekClient:
    def __init__(self):
        self.client = httpx.AsyncClient(
            base_url=BASE_URL,
            headers={
                "Authorization": f"Bearer {API_KEY}",
                "Content-Type": "application/json",
            },
            timeout=httpx.Timeout(120.0, connect=30.0),
            http2=False,
            verify=False,
            trust_env=False,  # 不走系统/环境代理，直连 DeepSeek（系统代理不通会导致 ConnectError）
        )

    async def chat(self, messages: list) -> str:
        """调用 DeepSeek API 获取回复 (OpenAI-compatible)"""
        payload = {
            "model": MODEL,
            "messages": messages,
            "max_tokens": 4096,
            "temperature": 0.7,
        }

        try:
            logger.info(f"DeepSeek chat request: {len(messages)} messages")
            response = await self.client.post("/chat/completions", json=payload)
            response.raise_for_status()
            data = response.json()
            text = data["choices"][0]["message"]["content"]
            logger.info(f"DeepSeek chat response: {len(text)} chars")
            return text
        except Exception as e:
            logger.error(f"DeepSeek API error: {str(e)}")
            raise RuntimeError(f"DeepSeek API error: {str(e)}")

    async def chat_stream(self, messages: list) -> AsyncGenerator[str, None]:
        """调用 DeepSeek API 获取流式回复 (OpenAI-compatible)"""
        payload = {
            "model": MODEL,
            "messages": messages,
            "max_tokens": 4096,
            "temperature": 0.7,
            "stream": True,
        }

        try:
            logger.info(f"DeepSeek stream request: {len(messages)} messages")
            async with self.client.stream("POST", "/chat/completions", json=payload) as response:
                response.raise_for_status()
                logger.info(f"DeepSeek stream response status: {response.status_code}")
                count = 0
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    if not line.startswith("data: "):
                        continue
                    data_str = line[6:].strip()
                    if data_str == "[DONE]":
                        logger.info(f"DeepSeek stream done, total tokens: {count}")
                        break
                    try:
                        chunk = json.loads(data_str)
                        delta = chunk.get("choices", [{}])[0].get("delta", {})
                        content = delta.get("content", "")
                        if content:
                            count += 1
                            if count <= 3:
                                logger.info(f"DeepSeek stream token {count}: {repr(content[:50])}")
                            yield content
                    except json.JSONDecodeError:
                        continue
        except Exception as e:
            logger.error(f"DeepSeek API streaming error: {str(e)}")
            raise RuntimeError(f"DeepSeek API streaming error: {str(e)}")


def get_deepseek_client() -> DeepSeekClient:
    return DeepSeekClient()
