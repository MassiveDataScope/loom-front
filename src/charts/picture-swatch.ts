/** A legend sample drawn on a canvas from its own SVG, in the colours and parts the screen shows it with. */
export class SwatchInk {
  readonly width: number;
  readonly height: number;

  constructor(private readonly svg: SVGSVGElement) {
    const [, , width, height] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    this.width = width!;
    this.height = height!;
  }

  paint(context: CanvasRenderingContext2D, x: number, y: number): void {
    context.save();
    context.translate(x, y);
    context.beginPath();
    context.rect(0, 0, this.width, this.height);
    context.clip();
    for (const shape of this.svg.querySelectorAll("rect, line, polygon, circle")) this.paintShape(context, shape);
    context.restore();
  }

  private paintShape(context: CanvasRenderingContext2D, shape: Element): void {
    const style = getComputedStyle(shape);
    if (style.display === "none" || getComputedStyle(shape.parentElement!).display === "none") return;
    context.beginPath();
    this.trace(context, shape);
    if (shape.localName !== "line" && style.fill !== "none") {
      context.fillStyle = style.fill;
      context.globalAlpha = Number(style.fillOpacity || 1);
      context.fill();
      context.globalAlpha = 1;
    }
    if (style.stroke === "none" || style.stroke === "") return;
    context.strokeStyle = style.stroke;
    context.lineWidth = Number.parseFloat(style.strokeWidth) || 1;
    context.setLineDash(style.strokeDasharray.split(/[ ,]+/).map(Number.parseFloat).filter(Number.isFinite));
    context.stroke();
  }

  /** A line to a point is a move to it while the path is empty. */
  private trace(context: CanvasRenderingContext2D, shape: Element): void {
    const at = (name: string) => Number(shape.getAttribute(name));
    if (shape.localName === "rect") context.rect(at("x"), at("y"), at("width"), at("height"));
    else if (shape.localName === "circle") context.arc(at("cx"), at("cy"), at("r"), 0, 2 * Math.PI);
    else if (shape.localName === "line") {
      context.lineTo(at("x1"), at("y1"));
      context.lineTo(at("x2"), at("y2"));
    } else {
      const points = shape.getAttribute("points")!.split(/[ ,]+/).map(Number);
      for (let index = 0; index < points.length; index += 2) context.lineTo(points[index]!, points[index + 1]!);
      context.closePath();
    }
  }
}
