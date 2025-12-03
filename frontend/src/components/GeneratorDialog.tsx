import React from "react";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "./ui/dialog.js";
import { PasswordGenerator } from "./PasswordGenerator.js";

interface GeneratorDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const GeneratorDialog = ({ open, onOpenChange }: GeneratorDialogProps) => {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>Password Generator</DialogTitle>
                </DialogHeader>
                <PasswordGenerator />
            </DialogContent>
        </Dialog>
    );
};

export default GeneratorDialog;
