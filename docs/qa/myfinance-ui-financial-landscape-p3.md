# P3 — Living Financial Landscape
- Base: 8447b236d78ea72782791223c71cac743c344945.
- Local SVG/CSS effects: flowing river for nonzero operating flow, lake ripples, swaying trees, drifting clouds, sun halo, flag motion, budget warning beacon. Selected zone highlighted. Ambient motion is decorative; financial shares and status remain the existing canonical P2 model.
- Whole scene and labels share a small desktop mouse-driven CSS perspective tilt (max 2.5 degrees X, 3.5 degrees Y). No WebGL, camera simulation or new dependency.
- Native motion toggle, initial SSR static, IntersectionObserver/foreground/reduced-motion gates, cleanup on unmount, coarse-pointer ambient motion reduced. User choice stays across filter/workspace remounts within the page. CSS animations pause when not eligible; no JS frame loop or polling.
- Existing money masking, finance loader, canonical calculations, database and routes unchanged.
- Full CI required. Authenticated Desktop/iPhone browser review still needed: movement, pause/resume, tab visibility, reduced motion, mobile scrolling, label alignment, negative flow and masked values. Do not claim device performance or visual QA until actually verified.
