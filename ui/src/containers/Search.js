import { Component } from "react";
import { connect } from "react-redux";
import { listSearchGraphs, searchSetLoading } from "../actions";
import GraphList from "../components/GraphList";

class Search extends Component {
  componentDidMount = () => {
    this.props.searchSetLoading(true);
    this.props.listSearchGraphs(0);
  };
  generateGraphList = () => {
    return this.props.search.graphs.map((graph, i) => {
      return (
        <li key={i}>
          {graph.uuid}:{graph.name}
        </li>
      );
    });
  };
  render() {
    if (this.props.search.isLoading) {
      return <div data-testid="loading">Loading...</div>;
    }
    if (this.props.search.graphs.length === 0) {
      return <div>no graphs</div>;
    }
    return (
      <div data-testid="graph-list" className="Search">
        <GraphList graphs={this.props.search.graphs} />
      </div>
    );
  }
}

const mapStateToProps = (state) => {
  return {
    auth: state.auth,
    search: state.search,
  };
};
const mapDispatchToProps = {
  listSearchGraphs,
  searchSetLoading,
};

export default connect(mapStateToProps, mapDispatchToProps)(Search);
