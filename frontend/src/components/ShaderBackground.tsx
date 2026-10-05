import { useEffect, useRef, useState } from "react";

// Aurora shader from the Stitch design (ANIMATION_18), with a smoothed pointer
// and a per-page accent that the background eases toward on navigation.
const VERT = `attribute vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }`;

const FRAG = `precision mediump float;
uniform float u_time;
uniform vec2 u_resolution;
uniform vec2 u_mouse;
uniform float u_accent;
uniform float u_scroll;

vec3 permute(vec3 x) { return mod(((x*34.0)+1.0)*x, 289.0); }
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
  m = m*m; m = m*m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / min(u_resolution.x, u_resolution.y);
  float t = u_time * 0.18;
  p += u_mouse * 0.06;
  p.y += u_scroll * 0.35;

  float n1 = snoise(vec2(p.x * 0.7 + t * 0.4, p.y * 0.7 - t * 0.3));
  float n2 = snoise(vec2(p.x * 1.2 - t * 0.5 + n1 * 0.6, p.y * 1.2 + t * 0.4 + n1 * 0.6));
  float n3 = snoise(vec2(p.x * 0.5 + t * 0.2, p.y * 0.5 + t * 0.1));

  float flow = smoothstep(-0.2, 0.8, n2);
  float glow1 = 1.0 - smoothstep(0.0, 1.4, length(p - vec2(-0.5 + u_accent * 0.4, 0.55 + sin(t*0.7)*0.2)));
  float glow2 = 1.0 - smoothstep(0.0, 1.6, length(p - vec2(0.7 - u_accent * 0.2, -0.3 + cos(t*0.5)*0.2)));

  vec3 base   = vec3(0.039, 0.039, 0.059);
  vec3 violet = vec3(0.424, 0.388, 1.0);
  vec3 pink   = vec3(0.957, 0.447, 0.714);
  vec3 cyan   = vec3(0.18, 0.62, 0.95);

  vec3 c = base;
  c += violet * (glow1 * (0.30 - u_accent * 0.08) + flow * 0.13);
  c += pink * (glow2 * (0.16 + u_accent * 0.12) + max(0.0, n1) * 0.09);
  c += cyan * (max(0.0, n3) * 0.06);

  float vignette = smoothstep(1.9, 0.4, length(p * vec2(0.8, 1.0)));
  c *= 0.62 + 0.38 * vignette;
  gl_FragColor = vec4(c, 1.0);
}`;

export default function ShaderBackground({ accent = 0 }: { accent?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const accentRef = useRef(accent);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    accentRef.current = accent;
  }, [accent]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) {
      setFallback(true);
      return;
    }

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(prog, "a_position");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, "u_time");
    const uRes = gl.getUniformLocation(prog, "u_resolution");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    const uAccent = gl.getUniformLocation(prog, "u_accent");
    const uScroll = gl.getUniformLocation(prog, "u_scroll");

    // The aurora is soft, so half resolution is visually identical and ~4x cheaper.
    const SCALE = 0.5;
    const resize = () => {
      const w = Math.max(1, Math.floor(window.innerWidth * SCALE));
      const h = Math.max(1, Math.floor(window.innerHeight * SCALE));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    const target = { x: 0, y: 0 };
    const mouse = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      target.x = (e.clientX / window.innerWidth) * 2 - 1;
      target.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let acc = accentRef.current;
    let scroll = 0;
    let raf = 0;
    const start = performance.now();

    // The aurora drifts slowly, so 30fps is visually identical to 60 and it
    // halves the work for every glass card's backdrop-filter, which has to
    // re-blur whenever the canvas behind it changes.
    const FRAME_MS = 1000 / 30;
    let lastDraw = -Infinity;

    const frame = (now: number) => {
      if (!reduced) raf = requestAnimationFrame(frame);
      if (now - lastDraw < FRAME_MS - 2) return;
      lastDraw = now;
      mouse.x += (target.x - mouse.x) * 0.04;
      mouse.y += (target.y - mouse.y) * 0.04;
      acc += (accentRef.current - acc) * 0.03;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scroll += (window.scrollY / maxScroll - scroll) * 0.06;

      gl.uniform1f(uTime, reduced ? 12 : (now - start) / 1000);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uAccent, acc);
      gl.uniform1f(uScroll, scroll);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    raf = requestAnimationFrame(frame);

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-void print:hidden">
      {fallback ? (
        <>
          <div className="absolute -left-[10%] -top-[15%] h-[600px] w-[600px] rounded-full bg-violet/20 blur-[120px] animate-float" />
          <div className="absolute right-[-5%] top-[40%] h-[520px] w-[520px] rounded-full bg-pink/12 blur-[140px] animate-float [animation-delay:-3s]" />
        </>
      ) : (
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      )}
      {/* Fine technical grid that fades out toward the bottom */}
      <div
        className="absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            "linear-gradient(rgb(255 255 255 / 0.035) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.035) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          maskImage: "radial-gradient(ellipse 80% 60% at 50% 0%, black 30%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 80% 60% at 50% 0%, black 30%, transparent 75%)",
        }}
      />
      {/* Film grain keeps the gradients from banding */}
      <div
        // Normal blend: mix-blend-overlay over the animated canvas cost a full-screen blend every frame
        className="absolute inset-0 opacity-[0.035]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
