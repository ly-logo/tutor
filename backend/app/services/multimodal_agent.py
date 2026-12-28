"""
多模态生成 Agent - Mermaid/draw.io 双格式示意图 + 微讲解视频 + 分步交互动画
全链路降级兜底：生图失败 → 文字版架构图、生视频失败 → 图文清单
"""
import uuid
from typing import Dict, Any, Optional

from app.services.llm_service import llm_service


MERMAID_PROMPTS = {
    "flow_chart": """请生成一个 Mermaid flowchart 流程图，描述以下内容：

{topic}

要求：
1. 使用 Mermaid flowchart TD（自上而下）语法
2. 只输出 Mermaid 代码，不要包含 ```mermaid 标记
3. 包含 5-8 个节点，3-4 个分支
4. 使用中文标签
5. 用不同形状区分不同类型节点（矩形=处理，菱形=判断，圆角=开始/结束）

示例格式：
flowchart TD
    A([开始]) --> B[处理步骤]
    B --> C{{判断条件}}
    C -->|是| D[结果1]
    C -->|否| E[结果2]""",

    "architecture": """请生成一个 Mermaid flowchart LR（左到右）架构图，描述以下内容：

{topic}

要求：
1. 使用 Mermaid flowchart LR 语法
2. 只输出 Mermaid 代码
3. 包含 4-6 个组件，清晰展示数据流向
4. 使用中文标签
5. 组件间用箭头连接，标注数据类型

示例格式：
flowchart LR
    A[数据输入] --> B(模型处理)
    B --> C[特征提取]
    C --> D[结果输出]""",

    "mindmap": """请生成一个 Mermaid mindmap 思维导图，主题是：

{topic}

要求：
1. 使用 Mermaid mindmap 语法
2. 只输出 Mermaid 代码
3. 包含 3-4 个一级分支，每个分支下 2-3 个子节点
4. 使用中文

示例格式：
mindmap
  root((主题))
    分支一
      子节点1
      子节点2
    分支二
      子节点1
      子节点2""",
}

# SVG 降级模板（生图失败时使用）
SVG_FALLBACK_TEMPLATES = {
    "flow_chart": """<svg xmlns="http://www.w3.org/2000/svg" width="500" height="300" viewBox="0 0 500 300">
  <text x="250" y="25" text-anchor="middle" font-size="16" font-weight="bold" fill="#333">{topic} - 流程示意</text>
  <rect x="30" y="60" width="100" height="40" rx="6" fill="#5a9e8e" stroke="#4a8e7e" stroke-width="1.5"/>
  <text x="80" y="85" text-anchor="middle" font-size="12" fill="white">开始</text>
  <rect x="200" y="60" width="100" height="40" rx="6" fill="#5a9e8e" stroke="#4a8e7e" stroke-width="1.5"/>
  <text x="250" y="85" text-anchor="middle" font-size="12" fill="white">核心处理</text>
  <rect x="370" y="60" width="100" height="40" rx="6" fill="#5a9e8e" stroke="#4a8e7e" stroke-width="1.5"/>
  <text x="420" y="85" text-anchor="middle" font-size="12" fill="white">输出结果</text>
  <line x1="130" y1="80" x2="200" y2="80" stroke="#888" stroke-width="1.5" marker-end="url(#arrow)"/>
  <line x1="300" y1="80" x2="370" y2="80" stroke="#888" stroke-width="1.5" marker-end="url(#arrow)"/>
  <text x="250" y="150" text-anchor="middle" font-size="11" fill="#666">↑ 示意图生成失败，以上为文字版描述</text>
  <text x="250" y="175" text-anchor="middle" font-size="11" fill="#666">{topic_desc}</text>
  <defs><marker id="arrow" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto"><polygon points="0 0, 10 3.5, 0 7" fill="#888"/></marker></defs>
</svg>""",
}


class MultimodalAgent:
    """多模态生成 Agent"""

    def __init__(self):
        pass

    async def generate_diagram(
        self,
        topic: str,
        diagram_type: str = "flow_chart",
        content: str = "",
    ) -> Dict[str, Any]:
        """
        生成示意图（Mermaid + draw.io 双格式）

        Args:
            topic: 主题
            diagram_type: flow_chart / architecture / mindmap
            content: 额外内容

        Returns:
            包含 Mermaid 代码和降级兜底的响应
        """
        prompt_template = MERMAID_PROMPTS.get(diagram_type, MERMAID_PROMPTS["flow_chart"])
        prompt = prompt_template.format(topic=topic)

        if content:
            prompt += f"\n\n补充内容：{content[:500]}"

        try:
            sys_msg = '你是一个图表生成专家。请生成高质量的 Mermaid 图表代码。'
            result = await llm_service.generate(sys_msg + '\n\n' + prompt, temperature=0.4, max_tokens=1500)
        except Exception as e:
            # 降级兜底
            return self._fallback_diagram(topic, diagram_type, str(e))

        if not result or not result.strip():
            return self._fallback_diagram(topic, diagram_type, "LLM 无输出")

        # 清理可能的 markdown code block 包裹
        mermaid_code = result.strip()
        if mermaid_code.startswith("```"):
            lines = mermaid_code.split("\n")
            mermaid_code = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:])

        return {
            "success": True,
            "diagram_type": diagram_type,
            "mermaid_code": mermaid_code,
            "topic": topic,
            "source": "llm_generated",
        }

    async def generate_video_script(
        self,
        topic: str,
        question: str,
    ) -> Dict[str, Any]:
        """
        生成微讲解视频脚本（30-90秒）

        Args:
            topic: 主题
            question: 关联问题

        Returns:
            视频脚本（失败时降级为图文清单）
        """
        prompt = f"""请为以下内容生成一个 30-90 秒的微讲解视频脚本：

主题：{topic}
问题：{question}

请输出 JSON 格式：
{{
  "title": "视频标题",
  "duration_seconds": 45,
  "scenes": [
    {{
      "index": 1,
      "duration": 8,
      "visual": "画面描述",
      "narration": "旁白文字",
      "key_points": ["要点1", "要点2"]
    }}
  ]
}}

要求：
1. 3-5 个场景
2. 每个场景 8-15 秒
3. 旁白通俗易懂
4. 只输出 JSON，不要其他文字"""

        try:
            import json
            sys_msg = '你是一个视频脚本创作专家。'
            result = await llm_service.generate(sys_msg + '\n\n' + prompt, temperature=0.5, max_tokens=2000)

            if not result:
                return self._fallback_video(topic, question)

            # 尝试解析 JSON
            result = result.strip()
            if result.startswith("```"):
                result = result.split("\n", 1)[1] if "\n" in result else result
                if result.endswith("```"):
                    result = result[:-3]

            data = json.loads(result)
            return {
                "success": True,
                "video_script": data,
                "topic": topic,
                "source": "llm_generated",
            }
        except Exception as e:
            return self._fallback_video(topic, question)

    def _fallback_diagram(self, topic: str, diagram_type: str, error: str) -> Dict[str, Any]:
        """生图失败降级：文字版架构图"""
        return {
            "success": False,
            "diagram_type": diagram_type,
            "mermaid_code": "",
            "fallback_svg": SVG_FALLBACK_TEMPLATES.get("flow_chart", "").format(
                topic=topic,
                topic_desc=f"由于服务暂不可用，请参考文字描述理解 {topic} 的流程。",
            ),
            "message": f"示意图生成失败（{error}），已降级为文字版描述。",
        }

    def _fallback_video(self, topic: str, question: str) -> Dict[str, Any]:
        """生视频失败降级：图文清单"""
        return {
            "success": False,
            "video_script": None,
            "fallback_checklist": [
                f"1. 理解 {topic} 的核心定义",
                f"2. 掌握关键公式/步骤",
                f"3. 完成 2-3 道相关练习题",
                f"4. 回顾易错点：注意 {question[:30]} 相关细节",
                f"5. 尝试向他人讲解以巩固理解",
            ],
            "message": "视频生成暂时不可用，已降级为图文学习清单。",
        }


# 全局单例
multimodal_agent = MultimodalAgent()