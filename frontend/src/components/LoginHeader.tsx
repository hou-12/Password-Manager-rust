
import React from 'react';
import AppLogo from './AppLogo.js';

const LoginHeader: React.FC = () => {
  return (
    <div className="text-center space-y-6 mb-8">
      <div className="flex justify-center">
        <div className="logo-container">
          <AppLogo size="large" withAnimation={true} />
        </div>
      </div>
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
          Secure Vault
        </h1>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto mt-2">
          Your trusted password manager with industry-standard encryption to protect your digital identity
        </p>
      </div>
    </div>
  );
};

export default LoginHeader;
