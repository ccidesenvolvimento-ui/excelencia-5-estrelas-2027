import Rh0034Demo from "./Rh0034Demo";
import Rh0034Operacional from "./Rh0034Operacional";

export default function Rh0034Page() {
  if (process.env.EXCELENCIA_AUTH_GUARD_ENABLED === "true") {
    return <Rh0034Operacional />;
  }

  return <Rh0034Demo />;
}
