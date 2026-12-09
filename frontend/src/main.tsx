import './global.css'
import { HeroUIProvider, ToastProvider } from '@heroui/react'
import React, { type CSSProperties } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { TONE_RGB } from './components/look/tones'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
        <HeroUIProvider>
            <ToastProvider placement="bottom-right" />
            <main
                className="w-screen h-screen bg-[#121212] text-foreground tone-wash overflow-hidden"
                style={{ '--tone': TONE_RGB.green } as CSSProperties}
            >
                <App />
            </main>
        </HeroUIProvider>
    </React.StrictMode>
)
