import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@fontsource-variable/schibsted-grotesk"
import "@fontsource-variable/jetbrains-mono"
import "@/styles/globals.css"
import { App } from "@/app/App"
import { Away } from "@/app/away"
import { mock, tauri } from "@/lib/ipc"

createRoot(document.getElementById("root")!).render(<StrictMode>{tauri || mock ? <App /> : <Away />}</StrictMode>)
