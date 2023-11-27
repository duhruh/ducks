import { Component, createContext } from "react";

const ServiceContext = createContext();

const withServices = (Child) => {
  return class extends Component {
    render() {
      return (
        <ServiceContext.Consumer>
          {(context) => <Child {...this.props} services={context.services} />}
        </ServiceContext.Consumer>
      );
    }
  };
};
export { withServices, ServiceContext };
