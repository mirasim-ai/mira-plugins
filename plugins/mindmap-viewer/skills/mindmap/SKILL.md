---
name: mindmap
description: Create and edit structured `.mindmap.json` files that Mira renders with the interactive Mindmap Viewer plugin.
---

# Mindmap JSON format

When asked to create or update a mindmap, write a `.mindmap.json` file with a recursive tree structure:

```json
{
  "label": "中心主题",
  "note": "可选补充说明",
  "children": [
    {
      "label": "一级分支",
      "children": [
        { "label": "二级要点", "note": "点击节点时显示" }
      ]
    }
  ]
}
```
