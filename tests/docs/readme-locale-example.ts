import { CellFormatter, ResultBuffer } from "@massivedatascope/loom-front/arrow";

const locale = "es-ES";
const timeZone = "Europe/Madrid";

export const buffer = new ResultBuffer({ formatter: new CellFormatter({ locale, timeZone }) });
