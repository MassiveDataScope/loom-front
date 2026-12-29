import type { SpanProps } from "./chart-span.js";
import { ChartFrame } from "./ChartFrame.js";
import { useChartView, type ChartViewProps } from "./ChartView.js";
import type { ChartSelection } from "./series.js";
import { SpanMark } from "./SpanMark.js";
import { SpanReset } from "./SpanReset.js";
import { useChartSpan } from "./use-chart-span.js";
import styles from "./Chart.module.css";

/** A chart over a continuous x, which shows the span it is given and lets a person ask for one. */
export function SpanChartView<Selection extends ChartSelection>({
  span,
  onSpanChange,
  ...props
}: Readonly<ChartViewProps<Selection> & SpanProps>) {
  const { model, content, labels } = props;
  const { frame, handlers, children, focus, scales } = useChartView(props);
  const gestures = useChartSpan({
    span,
    model,
    labels,
    onSpanChange,
    handlers,
    reading: focus,
    domain: content?.x,
    scales,
  });
  const extras = span && (
    <>
      {onSpanChange ? <SpanReset label={labels.showAll} onShowAll={() => onSpanChange(null)} /> : null}
      {model?.countOf(0) === 0 ? (
        <p className={styles.note} data-picture="note">
          {labels.emptySpan}
        </p>
      ) : null}
    </>
  );
  return (
    <ChartFrame {...frame} {...gestures.frame} {...gestures.handlers} extras={extras}>
      <SpanMark span={gestures.marked} scales={scales} />
      {children}
    </ChartFrame>
  );
}
