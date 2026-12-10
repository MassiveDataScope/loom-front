import { ResultBuffer } from "../../src/arrow";
import { RecordingBatchSink } from "../support/arrow-doubles";
import { describeBatchSinkContract } from "./batch-sink.contract";

describeBatchSinkContract("RecordingBatchSink", (budgetBytes) => new RecordingBatchSink(budgetBytes));
describeBatchSinkContract("ResultBuffer", (budgetBytes) => new ResultBuffer({ budgetBytes }));
