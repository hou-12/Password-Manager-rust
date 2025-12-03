
import React from 'react';

interface AppLogoProps {
  size?: 'small' | 'medium' | 'large';
  withAnimation?: boolean;
}

const AppLogo: React.FC<AppLogoProps> = ({ 
  size = 'medium', 
  withAnimation = true 
}) => {
  const sizeClasses = {
    small: 'h-8 w-auto',
    medium: 'h-12 w-auto',
    large: 'h-16 w-auto'
  };

  return (
    <div className={`inline-block ${withAnimation ? 'logo-shine' : ''}`}>
      <img 
        src="logo.png"
        alt="Secure Vault Logo" 
        className={`${sizeClasses[size]} ${withAnimation ? 'logo' : ''}`}
      />
    </div>
  );
};

export default AppLogo;
