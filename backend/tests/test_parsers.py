import pytest
from app.parsers.python_ast import PythonAstExtractor
from app.parsers.treesitter import ParserRegistry, SymbolExtractor


def test_python_ast_extractor():
    code = '''"""Module docstring."""
import os
from pathlib import Path

class Calculator:
    """A calculator class."""
    def add(self, a: int, b: int) -> int:
        """Adds two numbers."""
        return a + b

async def fetch_data(url: str) -> dict:
    """Async data fetcher."""
    return {}
'''
    extractor = PythonAstExtractor(repo_id="test-repo", file_path="calc.py")
    symbols = extractor.extract_symbols(code)

    assert len(symbols) >= 4
    names = {s.name: s for s in symbols}

    # Verify imports
    assert "os" in names
    assert names["os"].symbol_type == "import"

    # Verify class
    assert "Calculator" in names
    calc = names["Calculator"]
    assert calc.symbol_type == "class"
    assert "A calculator class." in (calc.docstring or "")

    # Verify method
    assert "add" in names
    add = names["add"]
    assert add.symbol_type == "method"
    assert add.parent_symbol_name == "Calculator"
    assert "a: int, b: int" in (add.signature or "")

    # Verify async function
    assert "fetch_data" in names
    fetch = names["fetch_data"]
    assert fetch.symbol_type == "function"
    assert "async def" in (fetch.signature or "")


def test_javascript_symbol_extraction():
    code = '''import { useState } from 'react';

class UserProfile {
    constructor(name) {
        this.name = name;
    }
}

function calculateScore(total, count) {
    return total / count;
}

const renderHeader = (title) => {
    return title;
};
'''
    extractor = SymbolExtractor(repo_id="test-repo", file_path="app.js")
    symbols = extractor.extract(code, language="javascript")

    assert len(symbols) >= 3
    names = {s.name: s for s in symbols}

    assert "react" in names or "UserProfile" in names
    assert "UserProfile" in names
    assert names["UserProfile"].symbol_type == "class"

    assert "calculateScore" in names
    assert names["calculateScore"].symbol_type == "function"

    assert "renderHeader" in names
    assert names["renderHeader"].symbol_type == "function"


def test_java_symbol_extraction():
    code = '''package com.repomind.example;

import java.util.List;

public interface Service {
    void execute();
}

public class OrderManager {
    public void processOrder(int orderId) {
        System.out.println(orderId);
    }
}
'''
    extractor = SymbolExtractor(repo_id="test-repo", file_path="OrderManager.java")
    symbols = extractor.extract(code, language="java")

    assert len(symbols) >= 3
    names = {s.name: s for s in symbols}

    assert "OrderManager" in names
    assert names["OrderManager"].symbol_type == "class"

    assert "Service" in names
    assert names["Service"].symbol_type == "interface"


def test_parser_registry_error_handling():
    registry = ParserRegistry()
    # Parsing an unsupported language returns None and error message, never crashes
    tree, err = registry.parse(b"def foo(): pass", "unsupported_lang_xyz")
    assert tree is None
    assert "not available" in err
