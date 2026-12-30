import { install } from "./install";
import { Landing } from "./landing";
export default function Page() {
  return <Landing site={install()} />;
}
