import { Component } from "react";
import { ServiceContext } from "./serviceContext";

class ServiceProvider extends Component {
  render() {
    return (
      <ServiceContext.Provider value={{ services: this.props.services }}>
        {this.props.children}
      </ServiceContext.Provider>
    );
  }
}

export default ServiceProvider;
