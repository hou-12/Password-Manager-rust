import React from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { Button } from './ui/button.js';
import { Card, CardContent } from './ui/card.js';
import { ChevronRight, ChevronLeft } from 'lucide-react';

export function Onboarding({ onComplete }: { onComplete: () => void }) {
    const [emblaRef, emblaApi] = useEmblaCarousel();

    const scrollPrev = React.useCallback(() => {
        if (emblaApi) emblaApi.scrollPrev();
    }, [emblaApi]);

    const scrollNext = React.useCallback(() => {
        if (emblaApi) emblaApi.scrollNext();
    }, [emblaApi]);

    return (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <Card className="w-full max-w-2xl overflow-hidden">
                <div className="embla overflow-hidden" ref={emblaRef}>
                    <div className="flex">
                        <div className="flex-[0_0_100%] min-w-0 p-6 space-y-4">
                            <h2 className="text-2xl font-bold text-center">Welcome to Linkify</h2>
                            <p className="text-center text-muted-foreground">
                                Your secure, local-first password manager.
                                Keep your credentials safe with military-grade encryption.
                            </p>
                            <div className="flex justify-center">
                                <img src="/logo.png" alt="Linkify Logo" className="w-32 h-32 object-contain" />
                            </div>
                        </div>
                        <div className="flex-[0_0_100%] min-w-0 p-6 space-y-4">
                            <h2 className="text-2xl font-bold text-center">Browser Extension</h2>
                            <p className="text-center text-muted-foreground">
                                Install our browser extension to auto-fill passwords and save new credentials as you browse.
                            </p>
                            <div className="bg-muted p-4 rounded-lg text-sm font-mono">
                                1. Open Chrome Extensions<br />
                                2. Load Unpacked<br />
                                3. Select 'browser_extension' folder
                            </div>
                        </div>
                        <div className="flex-[0_0_100%] min-w-0 p-6 space-y-4">
                            <h2 className="text-2xl font-bold text-center">Get Started</h2>
                            <p className="text-center text-muted-foreground">
                                You're all set! Start adding passwords or import them from another manager.
                            </p>
                            <div className="flex justify-center pt-4">
                                <Button onClick={onComplete} size="lg">Start Using Linkify</Button>
                            </div>
                        </div>
                    </div>
                </div>
                <div className="flex justify-between p-4 border-t">
                    <Button variant="ghost" onClick={scrollPrev}>
                        <ChevronLeft className="mr-2 h-4 w-4" /> Previous
                    </Button>
                    <Button variant="ghost" onClick={scrollNext}>
                        Next <ChevronRight className="ml-2 h-4 w-4" />
                    </Button>
                </div>
            </Card>
        </div>
    );
}
