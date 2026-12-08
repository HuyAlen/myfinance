import { redirect } from "next/navigation";

// Preserve old bookmarks without mounting the retired 3D workspace.
export default function Page() {
  redirect("/");
}
