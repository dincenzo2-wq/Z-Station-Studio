import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import './global.css'
import { HeroUIProvider, ToastProvider } from '@heroui/react'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
        <HeroUIProvider>
            <ToastProvider placement="bottom-right" />
            <main className="w-screen h-screen bg-canvas text-ink overflow-hidden">
                <App />
            </main>
        </HeroUIProvider>
    </React.StrictMode>
)
