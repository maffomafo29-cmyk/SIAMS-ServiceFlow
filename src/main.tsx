import React from 'react';import{createRoot}from'react-dom/client';import App from'./App';import'./index.css';

class ErrorBoundary extends React.Component<{children:React.ReactNode},{hasError:boolean;error?:Error}> {
  constructor(props:{children:React.ReactNode}){super(props);this.state={hasError:false};}
  static getDerivedStateFromError(_:Error){return{hasError:true};}
  componentDidCatch(error:Error,errorInfo:React.ErrorInfo){console.error('React error boundary caught:',error,errorInfo);}
  render(){if(this.state.hasError){return React.createElement('div',{className:'errorBoundary'},React.createElement('h2',null,'Something went wrong'),React.createElement('p',null,'The SIAMS ServiceFlow app encountered an error and refreshed.'),React.createElement('button',{onClick:()=>{this.setState({hasError:false});window.location.reload();}},'Reload page'));}return this.props.children;}
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App/>
    </ErrorBoundary>
  </React.StrictMode>
);
