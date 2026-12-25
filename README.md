# Sakura Katana · 樱花武士刀

独立的 3D 像素艺术武士刀项目，基于 [Dotta Experiments](https://github.com/aimrdy/dotta-experiments) 的 katana 范例制作（MIT 许可，详见 LICENSE）。保留樱花枝、飘落花瓣、刀锋流光以及 Pixel / Blocks / Cel 三种画风。

## 运行

需要 Node.js 20.19+ 和支持 WebGPU 的 Chrome 或 Edge：

```sh
npm install
npm run dev
```

访问 http://localhost:5210/ ，拖动旋转、滚轮缩放、双击重置。若浏览器不支持 WebGPU，可尝试 http://localhost:5210/?webgl 。生产构建：`npm run build`。
