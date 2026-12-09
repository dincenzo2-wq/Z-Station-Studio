import { heroui } from '@heroui/react'

export default heroui({
    themes: {
        dark: {
            colors: {
                background: '#121212',
                foreground: '#ffffff',
                content1: '#181818',
                content2: '#1f1f1f',
                content3: '#252525',
                primary: {
                    DEFAULT: '#1ed760',
                    foreground: '#000000',
                },
                success: {
                    DEFAULT: '#1ed760',
                    foreground: '#000000',
                },
                danger: {
                    DEFAULT: '#f3727f',
                    foreground: '#000000',
                },
                warning: {
                    DEFAULT: '#ffa42b',
                    foreground: '#000000',
                },
            },
        },
    },
})
