import zxcvbn from "zxcvbn";
// Calculate password strength based on multiple criteria
export const calculatePasswordStrength = (password: string): number => {
    const result = zxcvbn(password);
    // Convert zxcvbn score (0-4) to percentage (0-100)
    return (result.score / 4) * 100;
};

// Generate a secure password using a combination of character sets
export const generatePassword = (length: number = 16): string => {
    const upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const lower = "abcdefghijklmnopqrstuvwxyz";
    const number = "0123456789";
    const symbol = "!@#$%^&*()_+~`|}{[]:;?><,./-=";
    const charset = upper + lower + number + symbol;

    let password = "";

    if (charset.length === 0) {
        throw new Error("Character set is empty");
    }

    for (let i = 0; i < length; i++) {
        const randomIndex = Math.floor(Math.random() * charset.length);
        password += charset.charAt(randomIndex);
    }

    return password; // Example output: "kM!9pQz%1D7e#xLz"
};