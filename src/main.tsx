import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@fontsource-variable/geist"
import "@fontsource-variable/geist-mono"
import "@/styles/globals.css"
import { App } from "@/app/App"
import { Away } from "@/app/away"
import { mock, tauri } from "@/lib/ipc"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {tauri || mock ? <App /> : <Away />}
  </StrictMode>,
)
